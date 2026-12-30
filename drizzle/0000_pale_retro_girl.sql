CREATE TABLE "hexes" (
	"id" serial PRIMARY KEY NOT NULL,
	"order" integer NOT NULL,
	"draft" boolean DEFAULT true NOT NULL,
	"country_code" varchar(2),
	"trixels" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hexes_order_unique" UNIQUE("order")
);
--> statement-breakpoint
CREATE INDEX "hexes_draft_updated_at_idx" ON "hexes" USING btree ("draft","updated_at");