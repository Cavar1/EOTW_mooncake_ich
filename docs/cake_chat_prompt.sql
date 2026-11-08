create table cake_chat_prompt
(
    id             int auto_increment
        primary key,
    prompt_content text                               not null comment '提示词内容',
    enabled        tinyint(1) default 0               not null comment '是否启用（全表至多一条为1）',
    create_time    datetime default CURRENT_TIMESTAMP not null comment '创建时间',
    creator_id     int                                not null comment '创建管理员ID',
    update_time    datetime default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP comment '更新时间',
    updater_id     int                                not null comment '更新管理员ID'
)
    comment '对话注入提示词';
