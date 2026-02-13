import { Migration } from '@mikro-orm/migrations';

export class CoAuthorsAndLockingMigration extends Migration {
  async up(): Promise<void> {
    // Create co-authors pivot table
    this.addSql(
      'create table if not exists `article_co_authors` (`article_id` int unsigned not null, `user_id` int unsigned not null) default character set utf8mb4 engine = InnoDB;',
    );
    this.addSql(
      'alter table `article_co_authors` add primary key `article_co_authors_pkey`(`article_id`, `user_id`);',
    );
    this.addSql(
      'alter table `article_co_authors` add constraint `article_co_authors_article_id_foreign` foreign key (`article_id`) references `article` (`id`) on update cascade on delete cascade;',
    );
    this.addSql(
      'alter table `article_co_authors` add constraint `article_co_authors_user_id_foreign` foreign key (`user_id`) references `user` (`id`) on update cascade on delete cascade;',
    );

    // Add locking columns to article table
    this.addSql('alter table `article` add column `locked_by` int unsigned null;');
    this.addSql('alter table `article` add column `locked_at` datetime null;');
    this.addSql(
      'alter table `article` add constraint `article_locked_by_foreign` foreign key (`locked_by`) references `user` (`id`) on update cascade on delete set null;',
    );
  }
}
