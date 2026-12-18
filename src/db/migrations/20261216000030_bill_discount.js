// Discount and round-off from Prompt Rx's BillsMainCharges, so the bill total can be explained.

export async function up(knex) {
  // One ALTER per column: TiDB cannot place a column AFTER one added in the same statement.
  await knex.schema.alterTable('agent_bills', (t) => t.decimal('total_without_discount', 12, 2).nullable().after('total'));
  await knex.schema.alterTable('agent_bills', (t) => t.decimal('discount', 12, 2).nullable().after('total_without_discount'));
  await knex.schema.alterTable('agent_bills', (t) => t.decimal('round_off', 12, 2).nullable().after('discount'));
}

export async function down(knex) {
  await knex.schema.alterTable('agent_bills', (t) => {
    t.dropColumn('total_without_discount');
    t.dropColumn('discount');
    t.dropColumn('round_off');
  });
}
