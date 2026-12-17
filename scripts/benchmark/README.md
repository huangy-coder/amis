# amis 浏览器性能基准

这组基准用于比较同一台机器上的 amis 构建。[第三至第五阶段的 React 19 升级报告](react19.md)包含新旧版本、兼容性变动和三组构建的复测方法。[第一、二阶段的测量结果](#测量结果)保留原始对照。脚本使用本机服务、独立的无头 Chrome 实例和固定数据，不依赖后端或业务账号。

[业务灰度验证](../canary/README.md)记录了五种 React 宿主版本的实际交互、打包检查和修复后的对照结果。生产编辑器也可以通过 `--baseline` 指定旧版构建目录，逐轮交替测试两版。

## 快速复测

在仓库根目录执行。使用 `.nvmrc` 中的 Node.js 和随附的 npm。机器上需要安装 Chrome，非标准安装路径可以通过环境变量 `CHROME_PATH` 指定。`puppeteer-core` 本身不下载浏览器。

```sh
# 使用 nvm 时可以先执行 nvm install
npm ci
PUPPETEER_SKIP_DOWNLOAD=true npm ci --prefix packages/office-viewer
npm ls --all > /dev/null
npm ls --prefix packages/office-viewer --all > /dev/null
npm run build
npm run typecheck
npm run typecheck:consumer
npm run typecheck --prefix packages/office-viewer
npm run build --prefix packages/office-viewer
npm run check:bundles
npm test --workspaces -- --ci --maxWorkers=4
npm test --prefix packages/office-viewer -- --ci --maxWorkers=4

# 快速检查当前生产构建，预热后采样一次
npm run benchmark -- --rounds 1 --out /tmp/amis-current.json
npm run benchmark:startup -- --rounds 2 --out /tmp/amis-startup.json
npm run benchmark:editor -- --out /tmp/amis-editor.json
npm run benchmark:editor:build
npm run benchmark:editor -- --production --out /tmp/amis-editor-production.json
```

`office-viewer` 独立于 npm 工作区。上面的环境变量只跳过其 Excel 截图工具的浏览器下载，Jest 和这里的浏览器基准均不需要该下载。当前两个项目都使用 npm 默认的 peer 依赖检查。旧版对照按各自的锁文件和安装参数复现。显式安装的 `node-gyp` 用于编译缺少预构建二进制的原生依赖。构建脚本会重新生成 `packages/amis-formula/src/doc.ts`，提交前请检查生成差异。

构建后，`npm run typecheck:consumer` 会从 npm 包导出入口加载声明，用严格模式检查 [React 调用示例](consumer.tsx)。这个检查不使用工作区源码别名，并显式设置 `skipLibCheck: false`。

需要排查弹窗反复开关的内存占用时，可单独运行长循环。以下命令在第 10、60 和 200 次关闭弹窗并回收垃圾后额外统计 V8 堆快照。脚本只保存各类型的数量和浅层字节数，原始快照不会写入磁盘。堆快照会影响之后的采样，请将结果与常规计时分开解读。

```sh
npm run benchmark -- --rounds 1 --memory --dialog-opens 200 \
  --heap-samples 10,60,200 --out /tmp/amis-dialog-stress.json
```

`--dialog-opens` 默认为 50。它和 `--heap-samples` 里的每一项都应为 10 的正整数倍。指定采样点时不能超过开关总次数。两个参数都需要 `--memory`。

## 复现第一、二阶段的历史对比

以下命令只适用于第二阶段的源码和锁文件。当前工作区已经切换到 React 19，恢复原环境的步骤见[升级报告](react19.md#复测)。

旧版取自 `b07b9e53a69eacb5dc179b17f28fe8b7e86092c5`。在独立临时目录解包该提交，使用本次的工具依赖和两份锁文件安装。这样两边使用相同的 React、MobX 和打包工具，保留原提交的渲染代码。下面的命令接着上一步运行。

```sh
base=$(mktemp -d)
git archive b07b9e53a69eacb5dc179b17f28fe8b7e86092c5 | tar -x -C "$base"
cp .npmrc package.json package-lock.json "$base/"
cp packages/office-viewer/package-lock.json "$base/packages/office-viewer/"
(
  set -e
  cd "$base"
  HUSKY=0 npm ci
  PUPPETEER_SKIP_DOWNLOAD=true npm ci --prefix packages/office-viewer --legacy-peer-deps
  npm run build -w amis-formula -w amis-core -w amis-ui -w amis
)

npm run benchmark -- --baseline "$base/packages/amis/sdk" --rounds 5 --memory --out /tmp/amis-crud.json
npm run benchmark -- --baseline "$base/packages/amis/sdk" --renderer table --table-only --rounds 3 --out /tmp/amis-table.json

editor="$PWD/scripts/benchmark/editor.mjs"
(cd "$base" && node "$editor" --out /tmp/amis-editor-before.json)
node "$editor" --out /tmp/amis-editor-after.json
```

可用 `--sdk` 指定另一个待测 SDK 目录，默认读取 `packages/amis/sdk`。`--baseline` 指向已有的旧版 SDK 也可以，无需切换工作区。原版独立 `table` 的每轮滚动可能需要一分钟以上。为降低干扰，测量期间请避免并行构建、跑测试或执行其他高负载任务。

如需保留本机对照组，可以只缓存三个文件。再次执行 `npm ci` 会清空这个缓存。对比压缩体积时也要使用同一版本的 Node.js，避免压缩库版本差异影响结果。

```sh
cache=node_modules/.cache/amis-benchmark/b07b9e53
mkdir -p "$cache"
for file in sdk.js rest.js sdk.css
do
  cp "$base/packages/amis/sdk/$file" "$cache/"
done
npm run benchmark -- --baseline "$cache" --rounds 1
```

## 统计方法

`npm run benchmark:startup` 单独测量组合页从浏览器导航到内容就绪的耗时。默认对比当前 SDK 默认入口和轻量入口。用 `--baseline` 可加入第二阶段构建，配合 `--rounds 6` 覆盖全部运行次序。服务器对 JS 和 CSS 启用 gzip，Chrome 模拟下载 10 Mbit/s、上传 5 Mbit/s 和 40 ms 延迟。脚本核对实际请求的 JS 与 CSS、每个文件的压缩字节数以及 DOM。

以下规则适用于 `npm run benchmark` 和编辑器测试。

- 每个生产构建先完整预热一轮，再按轮交替新旧版本的执行顺序。附加 `--upgrade` 时轮换三版，6 轮覆盖全部执行顺序。每个样本打开新页面，表格、表单和组合页之间重新加载文档，禁用 HTTP 缓存。浏览器通过仅监听 `127.0.0.1` 的临时 HTTP 服务加载内存中的 SDK。`sdk.js` 和 CSS 已加载，`embed` 之后按需请求 `rest.js` 的开销计入挂载时间。
- 默认报告中位数。数组指标跨轮汇总全部有效样本，用最近秩法计算中位数和 P95。耗时变化按 `(优化后 / 优化前 − 1) × 100%` 计算。原始 JSON 保留分轮样本、浏览器版本、硬件信息和构建指纹。`sha256` 按顺序拼接 `sdk.js`、`rest.js`、`sdk.css` 计算，重新构建时生成信息可能改变指纹。
- 万行列表使用 4 列、本地数据、640 px 高的滚动区域和 100 行虚拟化阈值。CRUD 每页 10,000 行。`tableMountMs` 从调用 `embed` 到首行存在并确认滚动区域可用。`tableRowBuilds` 是首行出现后再过两帧时 `buildItemProps` 的累计调用次数，包含重复渲染。
- 滚动先跳到约 85% 的位置，再连续 60 帧每帧滚动 88 px。检查行号前进、行内容匹配和 DOM 行数上限。`frameMs` 是连续动画帧回调的间隔。`scrollTaskMs` 是 Chrome 主线程任务耗时增量，覆盖跳转、滚动和最后两帧。`scrollScriptMs` 是其中脚本执行时间的独立计数。两者都不能当作用户等待的时间。
- 200 个文本框关闭延迟更新，首个输入框交替写入 `yes` 和 `no`，其余 199 个通过 `disabledOn` 联动。每轮 22 次，去掉前 2 次。`inputMs` 从原生输入事件到最后一个控件的禁用状态更新，并逐一核验其余字段。它不包含屏幕呈现延迟，不能等同于 INP。`inputLoads` 统计异步组件加载函数调用次数，同一文件可能只产生一次网络请求。
- 表达式场景每次对 200 个 schema 使用 50 组数据，共 10,000 次 `getExprProperties` 调用，每次处理 `visibleOn` 和 `disabledOn` 两条规则。每轮预热 2 次、记录 7 次，并校验结果总和。
- 组合页包含 40 个文本框、按钮和 30 行 3 列的表格。等待全部文本框和第 30 行内容出现。每轮弹窗开关 6 次，去掉首次，记录点击到正文出现的时间，并等弹窗消失才继续。`--memory` 在计时结束后另开页面，默认连续开关 50 次，每 10 次让 Chrome 回收垃圾并采样堆、节点和监听器。短期堆波动无法证明有无长期泄漏。
- `--memory` 还分别打开普通表格和启用快速编辑的表格，每张表 2,500 行、2 列。保存首行模型的弱引用，卸载应用、清空 SDK 会话缓存、等待 600 ms 并触发 Chrome 垃圾回收，再检查弱引用能否取回行对象。堆数字包含整个页面的 JS，按 1 MiB = 1,048,576 字节换算。
- `dialogUnmount` 使用单独的组合页，连续开关 6 次弹窗，记录弹窗 DOM 节点和页面内所有 `ModalStore` 的弱引用，按对象去重统计状态对象。卸载页面、清空会话、等待 600 ms 并强制回收后，`nodesRetained` 和 `storesRetained` 表示仍能访问的对象数。此检查和连续开关的堆采样相互独立。
- 编辑器使用仓库自带的 Vite 示例，20 个文本框。预热 2 组之后测 10 组预览和返回编辑，要求模式切换且所有控件出现，再等一帧。真实拖拽将首字段放到第四个字段之前，第一次预热，其后记录 10 次。计时从 `drop` 事件开始，到画布顺序和保存的 schema 一致，排除移动鼠标与等待面板动画的时间。
- SDK 体积为 `sdk.js` 和 `rest.js` 分别用 Node 默认 gzip 压缩后的字节数之和。CSS、字体和其他按需资源未计入。

## 测量结果

2026 年 12 月 16 日在 Apple M5 Pro、macOS arm64、Chrome 159.0.8154.59 上测量。使用 Node.js 20.20.2 和 npm 10.8.2，两个 SDK 内置的 React 与 React DOM 均为 18.3.1。对照组为 `b07b9e53`，优化组为本次改动。结果反映本机的固定数据场景，不能直接推算其他设备的加载时间。

### 生产 SDK

CRUD、表单和组合页各测 5 轮，独立表格测 3 轮。除特别标注的 P95 外，耗时均为中位数。查看[CRUD 与表单原始样本](results/2026-12-16/crud.json)和[独立表格原始样本](results/2026-12-16/table.json)。

| 指标 | 优化前 | 优化后 | 变化 |
| --- | ---: | ---: | ---: |
| 万行 CRUD 首行出现 | 2,043.7 ms | 1,233.9 ms | -39.6% |
| 万行 CRUD 滚动主线程任务 | 1,007.8 ms | 304.9 ms | -69.7% |
| 万行 CRUD 帧间隔 P95 | 16.7 ms | 16.7 ms | 持平 |
| 万行 CRUD 初始行构造回调 | 30,000 次 | 150 次 | -99.5% |
| 独立万行表格首行出现 | 22,564.7 ms | 613.5 ms | -97.3% |
| 独立万行表格滚动主线程任务 | 85,658.3 ms | 304.2 ms | -99.6% |
| 独立万行表格帧间隔 P95 | 1,266.7 ms | 16.7 ms | -98.7% |
| 独立万行表格初始行构造回调 | 20,000 次 | 83 次 | -99.6% |
| 200 字段表单挂载 | 188.8 ms | 118.1 ms | -37.4% |
| 200 字段输入联动 P95 | 85.7 ms | 36.4 ms | -57.5% |
| 同类输入框异步加载函数调用 | 200 次 | 1 次 | -99.5% |
| 10,000 次表达式属性计算 | 83.3 ms | 4.5 ms | -94.6% |
| 组合页挂载 | 99.6 ms | 72.7 ms | -27.0% |
| 弹窗打开 | 16.7 ms | 16.6 ms | -0.6% |
| 弹窗打开 P95 | 16.9 ms | 17.5 ms | +3.6% |
| SDK 两个 JS 文件合计 gzip | 1,214,864 B | 1,216,241 B | +0.11% |

本机的 CRUD 在改动前后都接近 60 帧每秒，滚动期间的主线程任务总耗时下降了 69.7%。独立 `table` 和 CRUD 有不同的数据处理路径，需要分别看待。独立表格旧版三轮首行出现耗时为 17.69 至 23.03 秒，优化后为 613.2 至 615.6 毫秒。180 个滚动帧间隔中，旧版 174 个超过 25 ms，优化版为 0 个。

普通行按当前窗口和缓冲区构造，合并单元格会扩展窗口以保持内容完整。树形、响应式详情和汇总行仍先展开再截取窗口。行高一致时直接计算位置，行高不同时用树状数组维护高度差。表格行共享选中与未选中数据，避免逐个单元格重复整理整表。

表单输入联动 P95 低于 100 ms。组合页挂载缩短了 27.0%，尚未达到 30% 的目标。两份 JS 压缩后合计增加 1,377 B，未达到缩小 20% 的目标。此次调整保留了 SDK 的渲染器集合和现有分包方式。

### 内存和卸载

| 场景 | 优化前 JS 堆 | 优化后 JS 堆 | 变化 |
| --- | ---: | ---: | ---: |
| 普通表格卸载后 | 51.79 MiB | 8.92 MiB | -82.8% |
| 快速编辑表格卸载后 | 51.95 MiB | 9.07 MiB | -82.5% |

以上两项分别在独立文档中采样一次。旧版的键盘监听器绑定到第一个单元格实例，卸载后仍能通过弱引用取回首行模型。现在仅在有可编辑单元格时共享监听器，最后一个编辑器停用或卸载时移除。新版本的两个样本都已回收首行模型。这个对比包含页面运行时开销，只能用于判断该场景下的保留情况。

同一组合页从第 10 次到第 50 次关闭弹窗，旧版 JS 堆从 20.81 MiB 增至 21.15 MiB，优化版从 17.33 MiB 增至 17.65 MiB。两边每次采样均有 942 个 DOM 节点，监听器分别稳定在 325 和 323 个。弹窗打开时间 P95 从 16.9 ms 变为 17.5 ms，差值仅 0.6 ms，未观察到明确提速。

### Vite 开发模式下的编辑器

每个版本各启动一次 Vite，加载同一个 20 字段表单。每项记录 10 次有效操作。这里比较已经加载的界面，不包含 Vite 启动或依赖预构建。预览与编辑模式的 DOM 均通过字段数量校验，拖拽后还校验了保存的配置。查看[旧版样本](results/2026-12-16/editor-baseline.json)和[优化版样本](results/2026-12-16/editor-current.json)。

| 指标 | 优化前 | 优化后 | 变化 |
| --- | ---: | ---: | ---: |
| 切换至预览 | 53.0 ms | 35.2 ms | -33.6% |
| 返回编辑 | 286.5 ms | 199.1 ms | -30.5% |
| 拖拽松手到画布和配置更新 | 84.9 ms | 71.2 ms | -16.1% |

编辑器的样本量较小，适合在相同环境下复查交互耗时。开发模式的测量结果不代表生产 SDK 的性能。

### 回归验证

| 验证项 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 工作区 Jest 测试 | 1,279 | 1,299 |
| office-viewer Jest 测试 | 524 | 524 |
| 通过的快照 | 651 | 651 |

全量构建、受影响包重建和 `npm run typecheck` 均通过。Rollup 仍输出原有的类型诊断，Sass 和 FIS 仍有弃用或依赖解析警告。编辑器示例的浏览器检查单独列示。

新增 20 个回归用例，覆盖重复和并发加载、失败重试、表达式与过滤器隔离、子节点参数透传、按需弹层、行复用、合并单元格、嵌套和汇总行、选择状态、可变行高、滚动定位及快捷键清理。还在 Chrome 中用 500 行动态高度表格验证了内部滚动和外部滚动，包含前置 2,800 px 内容、有无固定表头、直接到底再回到顶部。
