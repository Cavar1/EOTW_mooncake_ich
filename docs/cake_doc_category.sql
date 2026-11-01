create table cake_doc_category
(
    id            int auto_increment
        primary key,
    category_name tinytext not null comment '分类名'
)
    comment '文档分类';

