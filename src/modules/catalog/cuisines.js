const values=['VIETNAMESE','INTERNATIONAL'];
const validate=value=>{if(!values.includes(value))throw Object.assign(new Error('cuisine phải là VIETNAMESE hoặc INTERNATIONAL'),{status:400});return value;};
module.exports={values,validate};
