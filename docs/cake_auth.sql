create table cake_auth
(
    id               int auto_increment comment '主键'
        primary key,
    token            varchar(512)                       not null comment '令牌',
    user_id          int                                not null comment '用户id',
    is_disabled      tinyint(1)                         not null comment '是否不可用',
    expire_time      datetime                           not null comment '过期时间',
    login_ip         varchar(45)                        null comment '登录IP',
    login_ua         varchar(255)                       null comment '登录User-Agent',
    last_active_time datetime                           not null comment '最近活跃时间',
    create_time      datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    update_time      datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    constraint cake_auth_token_uindex
        unique (token)
)
    comment '用户令牌';

create index cake_auth_user_id_index
    on cake_auth (user_id);

create index cake_auth_expire_time_index
    on cake_auth (expire_time);
