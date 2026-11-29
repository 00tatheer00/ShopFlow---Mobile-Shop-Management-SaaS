-- Two shops (A, B) with an owner, manager and cashier in A, an owner in B,
-- a platform super admin and a user with no shop yet.
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
 ('a0000000-0000-0000-0000-000000000001','ownera@x.com','{"full_name":"Owner A"}'),
 ('a0000000-0000-0000-0000-000000000002','cashiera@x.com','{"full_name":"Cashier A"}'),
 ('a0000000-0000-0000-0000-000000000003','managera@x.com','{"full_name":"Manager A"}'),
 ('b0000000-0000-0000-0000-000000000001','ownerb@x.com','{"full_name":"Owner B"}'),
 ('c0000000-0000-0000-0000-000000000001','admin@x.com','{"full_name":"Admin"}'),
 ('d0000000-0000-0000-0000-000000000001','loner@x.com','{"full_name":"Loner"}');
INSERT INTO shops(id,name,slug,city,status) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000000','Shop A','shop-a','Lahore','active'),
 ('bbbbbbbb-0000-0000-0000-000000000000','Shop B','shop-b','Karachi','active');
INSERT INTO shop_users(shop_id,user_id,role) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000001','shop_owner'),
 ('aaaaaaaa-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000002','cashier'),
 ('aaaaaaaa-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000003','manager'),
 ('bbbbbbbb-0000-0000-0000-000000000000','b0000000-0000-0000-0000-000000000001','shop_owner'),
 (NULL,'c0000000-0000-0000-0000-000000000001','super_admin');
INSERT INTO products(id,shop_id,name,sale_price,stock_quantity) VALUES
 ('aaaa0000-0000-0000-0000-00000000000a','aaaaaaaa-0000-0000-0000-000000000000','Phone A',1000000,10),
 ('bbbb0000-0000-0000-0000-00000000000b','bbbbbbbb-0000-0000-0000-000000000000','Phone B',1000000,10);
INSERT INTO customers(id,shop_id,name,phone) VALUES
 ('aaaacccc-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000000','Cust A','03001234567');
