insert into jxc_users(id,code,name,role,pw_hash) values('U1','111111','董事长','chair',crypt('pw1234',gen_salt('bf'))),('U2','444444','库管','keeper',crypt('pw1234',gen_salt('bf'))),('U3','333333','销售','sales',crypt('pw1234',gen_salt('bf'))),('U4','999999','内勤','clerk',crypt('pw1234',gen_salt('bf')));
insert into jxc_docs(k,id,d) values
('settings','app','{"id":"app","base":"GHS","co":{"zh":"华宝","en":"ChinaPaw"},"positions":[{"id":"POS1","dept":"wh","role":"keeper","n":{"zh":"仓管员","en":"Clerk"}}],"plan":{"limit":3}}'),
('wh','W1','{"id":"W1","n":{"zh":"总仓","en":"Main"}}'),('wh','W2','{"id":"W2","n":{"zh":"二仓","en":"Second"}}'),
('products','P1','{"id":"P1","code":"HX-1001","bar":"6920000000017","n":{"zh":"水泥","en":"Cement"},"unit":{"zh":"袋","en":"bag"},"cost":80,"price":100,"prices":{"retail":110,"wholesale":95,"vip":90},"cat":{"zh":"建材","en":"Materials"}}'),
('products','P2','{"id":"P2","code":"HX-1002","n":{"zh":"电动车","en":"E-bike"},"unit":{"zh":"台","en":"unit"},"cost":3000,"price":4200,"cat":{"zh":"车辆","en":"Vehicles"}}'),
('moves','M1','{"id":"M1","pid":"P1","wh":"W1","qty":100}'),('moves','M2','{"id":"M2","pid":"P1","wh":"W1","qty":-30}'),('moves','M3','{"id":"M3","pid":"P1","wh":"W2","qty":12}'),('moves','M4','{"id":"M4","pid":"P2","wh":"W1","qty":5}'),
('partners','C1','{"id":"C1","type":"cus","n":{"zh":"科菲五金","en":"Kofi"},"phone":"024","city":{"zh":"阿克拉","en":"Accra"}}'),
('partners','S1','{"id":"S1","type":"sup","n":{"zh":"华兴","en":"Huaxing"}}'),
('so','SO1','{"id":"SO1","cus":"C1","status":"shipped","items":[{"pid":"P1","qty":30,"price":100}]}'),
('fin','F1','{"id":"F1","type":"rcv","ref":"SO1","status":"verified","amount":1000}'),
('po','PO1','{"id":"PO1","sup":"S1","status":"received","items":[{"pid":"P1","qty":100,"price":80}]}'),
('vehicle','V1','{"id":"V1","status":"saved","vin":"LXXX123"}');
