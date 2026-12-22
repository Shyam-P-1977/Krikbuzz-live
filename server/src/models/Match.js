import mongoose from "mongoose";

const batterStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    runs: { type: Number, default: 0 },
    balls: { type: Number, default: 0 },
    fours: { type: Number, default: 0 },
    sixes: { type: Number, default: 0 },
    isOut: { type: Boolean, default: false },
    dismissal: { type: String, default: "" },
  },
  { _id: false }
);

const bowlerStatSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    legalBalls: { type: Number, default: 0 },
    runsConceded: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
  },
  { _id: false }
);

const inningsSchema = new mongoose.Schema(
  {
    battingTeamName: { type: String, default: "" },
    battingTeamShort: { type: String, default: "" },
    bowlingTeamName: { type: String, default: "" },
    bowlingTeamShort: { type: String, default: "" },
    totalRuns: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalBalls: { type: Number, default: 0 },
    extras: {
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
    },
    batters: { type: [batterStatSchema], default: [] },
    bowlers: { type: [bowlerStatSchema], default: [] },
    nextBatterIndex: { type: Number, default: 2 },
    bowlerIndex: { type: Number, default: 0 },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    shortName: { type: String, required: true },
    squad: { type: [String], required: true },
    bowlers: { type: [String], required: true },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    venue: { type: String, default: "Wankhede Virtual Arena" },
    format: { type: String, default: "T5" },
    maxOvers: { type: Number, default: 5 },
    maxWickets: { type: Number, default: 10 },
    currentGameId: { type: String, required: true },
    gameNumber: { type: Number, default: 1 },
    latestSeq: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["live", "completed", "paused"],
      default: "live",
    },
    innings: { type: Number, enum: [1, 2], default: 1 },
    target: { type: Number, default: null },
    resultText: { type: String, default: "" },
    postGameTicks: { type: Number, default: 0 },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    innings1: { type: inningsSchema, required: true },
    innings2: { type: inningsSchema, required: true },
    strikerName: { type: String, default: "" },
    nonStrikerName: { type: String, default: "" },
    currentBowlerName: { type: String, default: "" },
  },
  { timestamps: true }
);

const Match = mongoose.model("Match", matchSchema);

export default Match;
