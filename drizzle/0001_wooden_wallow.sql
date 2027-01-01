ALTER TABLE "hexes" ADD COLUMN "touched" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "hexes" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "hexes_draft_expires_at_idx" ON "hexes" USING btree ("draft","expires_at");