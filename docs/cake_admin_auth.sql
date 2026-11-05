create table cake_admin_auth
(
    id               int auto_increment comment '主键'
        primary key,
    token            varchar(512)                       not null comment '令牌',
    admin_id         int                                not null comment '管理员id',
    is_disabled      tinyint(1)                         not null comment '是否不可用',
    expire_time      datetime                           not null comment '过期时间',
    login_ip         varchar(45)                        null comment '登录IP',
    login_ua         varchar(255)                       null comment '登录User-Agent',
    last_active_time datetime                           not null comment '最近活跃时间',
    create_time      datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    update_time      datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    constraint cake_admin_auth_token_uindex
        unique (token)
)
    comment '管理员令牌';

create index cake_admin_auth_admin_id_index
    on cake_admin_auth (admin_id);

create index cake_admin_auth_expire_time_index
    on cake_admin_auth (expire_time);
