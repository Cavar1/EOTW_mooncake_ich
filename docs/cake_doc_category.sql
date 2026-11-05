create table cake_doc_category
(
    id            int auto_increment
        primary key,
    category_name varchar(50)                        not null comment '分类名',
    constraint cake_doc_category_name_uindex
        unique (category_name)
)
    comment '文档分类';
