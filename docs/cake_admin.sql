create table cake_admin
(
    id          int auto_increment
        primary key,
    name        varchar(50)                        not null comment '管理员用户名',
    password    varchar(100)                       not null comment '管理员密码（bcrypt 哈希）',
    create_time datetime default CURRENT_TIMESTAMP not null,
    constraint cake_admin_name_uindex
        unique (name)
)
    comment '管理员表';

-- 初始管理员（首次部署时手动执行一次，密码为明文占位，实际入库需替换为 bcrypt 哈希）
-- insert into cake_admin (name, password) values ('admin', '<bcrypt-hash>');