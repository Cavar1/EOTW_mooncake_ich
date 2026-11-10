create table cake_chat_session
(
    id          int auto_increment
        primary key,
    user_id     int                                  not null comment '所属用户ID',
    title       varchar(50)                          not null comment '会话标题',
    banned      tinyint(1) default 0                 not null comment '是否已封禁（对话超时终止后不可再提问）',
    create_time datetime   default CURRENT_TIMESTAMP not null comment '创建时间',
    update_time datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    delete_time datetime                             null comment '软删除时间',
    constraint cake_chat_session_user_id_fk
        foreign key (user_id) references cake_user (id)
)
    comment '对话会话';

create index cake_chat_session_user_id_index
    on cake_chat_session (user_id);

d);
