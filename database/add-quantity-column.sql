-- 游戏账本：加「数量」列（单价 = 金额/数量，由前端计算，无需存列）
-- 在 Supabase SQL Editor 执行，已加过会跳过
ALTER TABLE game_transactions
  ADD COLUMN IF NOT EXISTS quantity INTEGER DEFAULT 1 CHECK (quantity >= 1);

-- 已有记录数量默认 1（即单价 = 原总价），保持历史数据不变
UPDATE game_transactions SET quantity = 1 WHERE quantity IS NULL;
