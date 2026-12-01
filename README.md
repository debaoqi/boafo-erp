# Boafo ERP

Boafo ERP 是面向非洲 54 国的移动端进销存 / ERP，由华宝进销存 v1.15.16 改造而来：
- 保留华宝的界面风格、登录方式（部门 → 职位 → 人员 → 密码）、多人与门店名额方案、语言与国家 / 本位币、热更新与推送。
- 保留全部消息功能（群聊、私聊、语音、图片、文件、已读、请假）和商品条码 / 车辆铭牌识别。
- 业务功能按精斗云式 ERP 重做：购货订单、购货单 / 退货、销货订单、销货单 / 退货、调拨、其他入库 / 出库（盘盈 / 盘亏）、成本调整、收款单 / 付款单（核销）、其他收入 / 支出、库存查询与盘点、18 张报表、系统参数、职位权限矩阵、操作日志、数据导入与备份。
- 单据保存即生效，审核后锁定（不可修改、不可删除），反审核后可修改。库存成本用移动加权平均。

## 地址
- 网页版 / 手机桌面版：https://debaoqi.github.io/boafo-erp/
- 网站端（电脑）：https://debaoqi.github.io/boafo-erp/web.html
- 安卓 APK：https://debaoqi.github.io/boafo-erp/app/Boafo.apk（包名 `com.boafo.erp`，可与华宝进销存同时安装）

## 云端
与华宝进销存使用同一个 Supabase 项目，但数据完全分开（表、函数、推送队列、语音存储都使用 `bf_` / `bf-` 前缀）。
1. Supabase → SQL Editor 运行 `supabase/schema.sql`（可重复运行）。首次运行会自动从华宝进销存导入：账号（密码不变）、职位、公司信息、仓库、商品（当前库存作为期初）、客户、供应商、条码档案。
2. 运行之前，软件自动使用本机模式；运行之后自动切换到云端多人同步。
3. 边缘函数：`supabase/functions/bf-push`、`bf-vehicle-ocr`、`bf-language`，与华宝的同名函数用相同的密钥（FCM_SERVICE_ACCOUNT、PUSH_WEBHOOK_SECRET、GEMINI_VEHICLE_API_KEY）。
4. 手机后台推送：在 Firebase 项目里添加安卓应用 `com.boafo.erp`，把新的 google-services.json 放进 GitHub Secret `FIREBASE_ANDROID_CONFIG`。

## 开发
- `python3 build.py`：把 `src/` 合并成 `www/index.html` 与 `www/web.html`。
- 测试：`tests_bf/t_engine.py`（库存 / 成本 / 往来计算引擎）、`tests_bf/t_sql.py`（云端权限）、`tests_bf/t_cloud.py`（多设备同步）。
