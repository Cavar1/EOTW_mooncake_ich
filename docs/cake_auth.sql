create table cake_auth
(
    token       varchar(512)                       not null comment '令牌'
        primary key,
    user_id     int                                not null comment '用户id',
    is_disabled tinyint(1)                         not null comment '是否不可用',
    expire_time datetime                           not null comment '过期时间',
    create_time datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    update_time datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    constraint cake_auth_token_uindex
        unique (token)
)
    comment '用户令牌';

create index cake_auth_user_id_index
    on cake_auth (user_id);

create index cake_auth_expire_time_index
    on cake_auth (expire_time);
