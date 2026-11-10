create table cake_doc_body
(
    doc_id      int                                not null
        primary key,
    doc_body    longtext                           not null comment '正文',
    create_time datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    update_time datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间'
)
    comment '文档正文';

create fulltext index cake_doc_body_index
    on cake_doc_body (doc_body) WITH PARSER ngram;

