// Special customers get a discount (percent); null means a regular customer. Staff get an
// optional mobile number, used to tell the delivery person about an assigned delivery on WhatsApp.

export async function up(knex) {
  await knex.schema.alterTable('customers', (t) => {
    t.decimal('discount_percent', 5, 2).nullable().after('notes');
  });
  await knex.schema.alterTable('users', (t) => {
    // E.164, e.g. +919876543210.
    t.string('mobile', 16).nullable().after('full_name');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('mobile');
  });
  await knex.schema.alterTable('customers', (t) => {
    t.dropColumn('discount_percent');
  });
}
