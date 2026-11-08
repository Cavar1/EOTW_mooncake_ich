create table cake_checkin_chat
(
    id          int auto_increment
        primary key,
    user_id     int                                not null comment '用户ID',
    message_id  int                                not null comment '完成的助手消息ID',
    create_time datetime default CURRENT_TIMESTAMP not null comment '回复完成时间',
    constraint cake_checkin_chat_message_id_unique
        unique (message_id),
    constraint cake_checkin_chat_user_id_fk
        foreign key (user_id) references cake_user (id),
    constraint cake_checkin_chat_message_id_fk
        foreign key (message_id) references cake_chat_message (id)
)
    comment '打卡对话记录';

create index cake_checkin_chat_user_id_index
    on cake_checkin_chat (user_id);
