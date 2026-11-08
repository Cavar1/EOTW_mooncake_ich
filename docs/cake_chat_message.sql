create table cake_chat_message
(
    id           int auto_increment
        primary key,
    session_id   int                                not null comment '所属会话ID',
    seq          int                                not null comment '会话内序号（重建上下文用）',
    role         varchar(10)                        not null comment '角色：user / assistant / tool',
    content      longtext                           not null comment '正文（tool 行为工具结果）',
    reasoning    longtext                           null comment '思维链（仅 assistant，不向前端提供）',
    tool_calls   json                               null comment '模型发起的工具调用（仅 assistant）',
    tool_call_id varchar(64)                        null comment '工具结果对应的调用ID（仅 tool）',
    status       varchar(10) default 'done'         not null comment '状态：streaming / done / aborted（仅 assistant）',
    create_time  datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    constraint cake_chat_message_session_id_fk
        foreign key (session_id) references cake_chat_session (id) on delete cascade,
    constraint cake_chat_message_seq_unique
        unique (session_id, seq)
)
    comment '对话消息';

create index cake_chat_message_session_id_index
    on cake_chat_message (session_id);
