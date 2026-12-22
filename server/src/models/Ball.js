import mongoose from "mongoose";

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    gameId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    overDisplay: { type: String, required: true },
    isLegal: { type: Boolean, required: true },
    runs: { type: Number, required: true },
    batterRuns: { type: Number, required: true },
    extraRuns: { type: Number, default: 0 },
    extraType: {
      type: String,
      enum: ["none", "wide", "noball"],
      default: "none",
    },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: "" },
    dismissedBatter: { type: String, default: "" },
    batterName: { type: String, required: true },
    nonStrikerName: { type: String, required: true },
    bowlerName: { type: String, required: true },
    battingTeamShort: { type: String, required: true },
    bowlingTeamShort: { type: String, required: true },
    totalRunsAfter: { type: Number, required: true },
    wicketsAfter: { type: Number, required: true },
    oversAfter: { type: String, required: true },
    summaryText: { type: String, required: true },
    commentary: { type: String, default: null },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, gameId: 1, innings: 1, over: 1 });

const Ball = mongoose.model("Ball", ballSchema);

export default Ball;
