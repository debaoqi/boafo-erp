# 重建本地测试库：华宝 v1.15 结构 + 示例数据 + Boafo 结构（自动导入）
P="psql -h /tmp -p 5444 -U postgres -q"
$P -c "drop database if exists bf" -c "create database bf"
$P -d bf -f /home/claude/v115/supabase/schema.sql >/dev/null 2>&1
$P -d bf -v ON_ERROR_STOP=1 -f /home/claude/boafo/tests_bf/jxc_fixture.sql >/dev/null
$P -d bf -v ON_ERROR_STOP=1 -f /home/claude/boafo/supabase/schema.sql 2>&1 | grep -i "error\|已导入"
