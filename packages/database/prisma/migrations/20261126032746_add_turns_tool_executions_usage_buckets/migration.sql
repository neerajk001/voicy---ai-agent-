-- CreateEnum
CREATE TYPE "TurnInputKind" AS ENUM ('AUDIO', 'TEXT');

-- CreateEnum
CREATE TYPE "TurnStatus" AS ENUM ('PROCESSING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "Turn" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "clientTurnId" UUID NOT NULL,
    "inputHash" VARCHAR(64) NOT NULL,
    "inputKind" "TurnInputKind" NOT NULL,
    "inputText" TEXT,
    "replyText" TEXT,
    "status" "TurnStatus" NOT NULL DEFAULT 'PROCESSING',
    "errorCode" VARCHAR(64),
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),
    "leaseUntil" TIMESTAMPTZ(3) NOT NULL,
    "sttMs" INTEGER,
    "llmMs" INTEGER,
    "toolMs" INTEGER,
    "backendMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "estimatedCostMicros" BIGINT,

    CONSTRAINT "Turn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolExecution" (
    "id" UUID NOT NULL,
    "turnId" UUID NOT NULL,
    "providerCallId" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "safeArguments" JSONB NOT NULL,
    "safeResult" JSONB,
    "status" VARCHAR(16) NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ToolExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageBucket" (
    "id" UUID NOT NULL,
    "scopeKey" VARCHAR(128) NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    "windowKind" VARCHAR(16) NOT NULL,
    "turns" INTEGER NOT NULL DEFAULT 0,
    "reservedMicros" BIGINT NOT NULL DEFAULT 0,
    "actualMicros" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageBucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Turn_sessionId_startedAt_idx" ON "Turn"("sessionId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Turn_sessionId_clientTurnId_key" ON "Turn"("sessionId", "clientTurnId");

-- CreateIndex
CREATE INDEX "ToolExecution_turnId_idx" ON "ToolExecution"("turnId");

-- CreateIndex
CREATE UNIQUE INDEX "ToolExecution_turnId_providerCallId_key" ON "ToolExecution"("turnId", "providerCallId");

-- CreateIndex
CREATE UNIQUE INDEX "UsageBucket_scopeKey_windowKind_windowStart_key" ON "UsageBucket"("scopeKey", "windowKind", "windowStart");

-- AddForeignKey
ALTER TABLE "Turn" ADD CONSTRAINT "Turn_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolExecution" ADD CONSTRAINT "ToolExecution_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
