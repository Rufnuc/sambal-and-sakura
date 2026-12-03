-- Bookings print on the kitchen printer: the new-booking ticket and a "cancelled" slip when the customer cancels.
ALTER TABLE "Booking" ADD COLUMN "printedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "customerCancelledAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "cancelPrintedAt" TIMESTAMP(3);
-- Existing bookings count as already printed, so switching this on doesn't print them all.
UPDATE "Booking" SET "printedAt" = CURRENT_TIMESTAMP;
CREATE INDEX "Booking_printedAt_createdAt_idx" ON "Booking"("printedAt", "createdAt");
