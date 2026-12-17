// StrictMode 在开发环境会依次执行挂载、清理、再次挂载，期间复用同一个
// 实例。事件和订阅仍同步解绑，仅推迟不可逆的状态树销毁。真正卸载时，
// 同一轮内不会再有挂载来取消清理。生产环境保留同步销毁。
const pending = new WeakMap<object, () => void>();

export function retainStore(store: object) {
  if (process.env.NODE_ENV !== 'production') pending.delete(store);
}

export function releaseStore(store: object, dispose: () => void) {
  if (process.env.NODE_ENV === 'production') {
    dispose();
    return;
  }

  pending.set(store, dispose);
  Promise.resolve().then(() => {
    if (pending.get(store) === dispose) {
      pending.delete(store);
      dispose();
    }
  });
}
