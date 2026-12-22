import mongoose from "mongoose";

const leaderboardEntrySchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: { type: String, required: true },
    points: { type: Number, default: 0 },
    predictionsCount: { type: Number, default: 0 },
    exactHits: { type: Number, default: 0 },
    adjacentHits: { type: Number, default: 0 },
  },
  { timestamps: true }
);

leaderboardEntrySchema.index({ matchId: 1, userId: 1 }, { unique: true });
leaderboardEntrySchema.index({
  matchId: 1,
  points: -1,
  exactHits: -1,
  updatedAt: 1,
});

const LeaderboardEntry = mongoose.model(
  "LeaderboardEntry",
  leaderboardEntrySchema
);

export default LeaderboardEntry;
