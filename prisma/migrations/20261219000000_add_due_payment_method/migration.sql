-- Add 'due' value to PaymentMethod enum for credit / pay-later bills
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'due';
