create table cake_doc
(
    id                 int auto_increment
        primary key,
    doc_title          tinytext                           not null comment '标题',
    doc_category_id    int                                not null comment '分类ID',
    doc_reference      varchar(30)                        not null comment '参考来源',
    doc_reference_link varchar(500)                       not null comment '参考来源链接',
    create_time        datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    creator_id         int                                not null comment '创建用户ID',
    update_time        datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    updater_id         int                                not null comment '更新用户ID',
    delete_time        datetime                           null comment '软删除时间，NULL 为正常',
    constraint cake_doc_category_id_fk
        foreign key (doc_category_id) references cake_doc_category (id)
)
    comment '文档属性';

