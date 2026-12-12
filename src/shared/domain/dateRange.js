const { date, fail } = require('./foodWorkflow');

const range = (query, maxDays = 366) => {
  const to = query.to === undefined ? new Date().toISOString().slice(0,10) : date(query.to,"to");
  const start = new Date(`${to}T00:00:00Z`); start.setUTCDate(start.getUTCDate()-29);
  const from = query.from === undefined ? start.getUTCFullYear()<1?'0001-01-01':start.toISOString().slice(0,10) : date(query.from,"from");
  if (!from || !to || from>to || (Date.parse(to)-Date.parse(from))/86400000>=maxDays) fail(400,`Khoảng ngày phải hợp lệ, tối đa ${maxDays} ngày`);
  return {from,to};
};

module.exports = range;
