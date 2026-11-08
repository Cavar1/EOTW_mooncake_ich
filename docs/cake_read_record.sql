create table cake_read_record
(
    id          int auto_increment
        primary key,
    user_id     int                                not null comment '用户ID',
    doc_id      int                                not null comment '文档ID',
    create_time datetime default CURRENT_TIMESTAMP not null comment '读完（上报）时间',
    constraint cake_read_record_user_doc_unique
        unique (user_id, doc_id),
    constraint cake_read_record_user_id_fk
        foreign key (user_id) references cake_user (id),
    constraint cake_read_record_doc_id_fk
        foreign key (doc_id) references cake_doc (id)
)
    comment '打卡阅读记录';
