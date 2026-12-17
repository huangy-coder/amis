#!/bin/bash
set -e


echo "building"
node ./scripts/generate-search-data.js

FIS_TEMP_DIR="${FIS_TEMP_DIR:-$PWD/node_modules/.cache/amis-docs}" \
  ./node_modules/.bin/fis3 release gh-pages -c

# 拷贝一份兼容之前的访问路径
cp -r gh-pages/zh-CN/docs/* gh-pages/docs/

cp ./packages/amis/schema.json ./gh-pages

cp -r mock gh-pages/

# macOS 默认会为扩展属性添加 ._ 文件，SDK 只需要实际构建产物。
COPYFILE_DISABLE=1 tar -zcf sdk.tar.gz packages/amis/sdk

mv sdk.tar.gz gh-pages/

# 加这个 github page 就不会忽略下划线开头的文件
touch gh-pages/.nojekyll
