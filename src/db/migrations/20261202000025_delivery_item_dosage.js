// Optional dosage per ordered medicine (e.g. "500 mg, 1-0-1"), entered on the pending medicine order form.

export async function up(knex) {
  await knex.schema.alterTable('delivery_items', (t) => {
    t.string('dosage', 100).nullable().after('medicine');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('delivery_items', (t) => {
    t.dropColumn('dosage');
  });
}
