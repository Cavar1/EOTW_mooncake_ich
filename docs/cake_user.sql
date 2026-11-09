create table cake_user
(
    id          int auto_increment
        primary key,
    name        varchar(50)                        not null comment '用户名',
    password    varchar(100)                       not null comment '用户密码',
    create_time datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    delete_time datetime                           null comment '软删除时间，NULL 为正常'
)
    comment '前台用户表';