const { pool, endpoint, getUnits } = require('../../shared/domain/foodWorkflow');

const categories = endpoint(async (req, res) => {
  res.json({ categories: (await pool.query('SELECT id, name FROM ingredient_categories ORDER BY name, id')).rows });
});
const units = endpoint(async (req, res) => res.json({ units: await getUnits() }));

module.exports = { categories, units };
