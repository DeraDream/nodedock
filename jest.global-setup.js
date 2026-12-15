// 固定测试时区，避免解析时间的断言随运行机器的时区变化。
module.exports = async () => {
  process.env.TZ = 'UTC';
};
