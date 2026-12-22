import mongoose from "mongoose";

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    gameId: { type: String, required: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: { type: String, required: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true },
    bucket: {
      type: String,
      required: true,
      enum: ["0-5", "6-10", "11+"],
    },
    settled: { type: Boolean, default: false },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
    pointsAwarded: { type: Number, default: 0 },
    settledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

predictionSchema.index(
  { matchId: 1, gameId: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, gameId: 1, innings: 1, over: 1, settled: 1 });
predictionSchema.index({ matchId: 1, userId: 1, settled: 1, settledAt: -1, _id: -1 });

const Prediction = mongoose.model("Prediction", predictionSchema);

export default Prediction;
