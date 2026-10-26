create table cake_doc
(
    id          int auto_increment
        primary key,
    doc_title   tinytext                           not null comment '标题',
    create_time datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    creator_id  int                                not null comment '创建用户ID',
    update_time datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    updater_id  int                                not null comment '更新用户ID'
)
    comment '文档属性';

