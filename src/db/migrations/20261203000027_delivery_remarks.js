// Free-text remarks on an order's delivery (e.g. "call before coming", "give to the guard"),
// entered with the order and shown wherever the order is.

export async function up(knex) {
  await knex.schema.alterTable('deliveries', (t) => {
    t.string('remarks', 500).nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('deliveries', (t) => {
    t.dropColumn('remarks');
  });
}
