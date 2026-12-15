// Jest 全局初始化：为原生模块提供官方 mock，保证解析器等纯逻辑可以在 Node 环境中测试。
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
