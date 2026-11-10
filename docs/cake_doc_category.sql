create table cake_doc_category
(
    id            int auto_increment
        primary key,
    category_name varchar(50)                        not null comment '分类名',
    delete_time   datetime                           null comment '软删除时间，NULL 为正常',
    active_name   varchar(50)
        generated always as (if(delete_time is null, category_name, null)) virtual
        comment '活跃分类名（软删除时为 NULL，供唯一索引兜底）',
    constraint cake_doc_category_active_name_uindex
        unique (active_name)
)
    comment '文档分类';
