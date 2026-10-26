create table cake_user
(
    id          int auto_increment
        primary key,
    name        varchar(50)                        not null comment '用户名',
    password    varchar(100)                       not null comment '用户密码（bcrypt 哈希）',
    create_time datetime default CURRENT_TIMESTAMP not null
)
    comment '前台用户表';