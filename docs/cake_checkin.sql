create table cake_checkin
(
    id          int auto_increment
        primary key,
    user_id     int                                not null comment '用户ID',
    create_time datetime default CURRENT_TIMESTAMP not null comment '点击「完成打卡」时间',
    constraint cake_checkin_user_id_unique
        unique (user_id),
    constraint cake_checkin_user_id_fk
        foreign key (user_id) references cake_user (id)
)
    comment '打卡确认记录';
