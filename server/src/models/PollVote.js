import mongoose from "mongoose";

const voteSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  gameId: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  team: { type: String, required: true },
});
voteSchema.index({ matchId: 1, gameId: 1, userId: 1 }, { unique: true });
export default mongoose.model("PollVote", voteSchema);
