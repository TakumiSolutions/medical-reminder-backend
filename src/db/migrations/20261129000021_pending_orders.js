// Pending medicine orders: a medicine that was out of stock, taken down for a reminder
// patient or a walk-in. Stored as a reminder cycle that is already marked Ordered and has
// no reminder dates, so it appears on the Ordered page and creates its delivery like any
// other order.

export async function up(knex) {
  // One column per ALTER: TiDB cannot place a column AFTER one added in the same statement.
  await knex.schema.alterTable('reminder_cycles', (t) => {
    t.enum('source', ['reminder', 'pending_order']).notNullable().defaultTo('reminder').after('agent_bill_id');
  });
  await knex.schema.alterTable('reminder_cycles', (t) => {
    // Set for pending orders only.
    t.enum('patient_type', ['reminder', 'walk_in']).nullable().after('source');
  });
  // A pending order has no reminder interval.
  await knex.schema.alterTable('reminder_cycles', (t) => {
    t.smallint('interval_days').unsigned().nullable().alter();
  });
}

export async function down(knex) {
  await knex('reminder_cycles').whereNull('interval_days').update({ interval_days: 0 });
  await knex.schema.alterTable('reminder_cycles', (t) => {
    t.smallint('interval_days').unsigned().notNullable().alter();
  });
  await knex.schema.alterTable('reminder_cycles', (t) => {
    t.dropColumn('patient_type');
  });
  await knex.schema.alterTable('reminder_cycles', (t) => {
    t.dropColumn('source');
  });
}
