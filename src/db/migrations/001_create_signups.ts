import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  return knex.schema.createTable('signups', (table) => {
    table.increments('id').primary();
    table.text('user_id').notNullable();
    table.text('interview_type').notNullable();
    table.text('signup_id').notNullable();
    table.text('calendar_link').nullable();
    table.text('timezone').notNullable();
    table.integer('desired_pairings').notNullable();
    table.integer('remaining_pairings').notNullable();
    table.timestamp('expires_at').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.text('status').notNullable();

    table.unique(['user_id', 'interview_type', 'signup_id']);
    table.index(['status', 'interview_type', 'expires_at'], 'idx_active_signups');
  });
}

export async function down(knex: Knex): Promise<void> {
  return knex.schema.dropTable('signups');
}
