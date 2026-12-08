// A third way an order reaches the patient: sent by courier (needs an address, like home delivery).

export async function up(knex) {
  await knex.raw("ALTER TABLE deliveries MODIFY COLUMN method ENUM('delivery','pickup','courier') NOT NULL");
}

export async function down(knex) {
  await knex('deliveries').where({ method: 'courier' }).update({ method: 'delivery' });
  await knex.raw("ALTER TABLE deliveries MODIFY COLUMN method ENUM('delivery','pickup') NOT NULL");
}
