import mongoose from "mongoose";

const factCheckSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["verified", "inaccurate", "unverifiable"],
      required: true,
    },
    summary: { type: String, required: true },
    checkedAt: { type: Date, required: true },
    checkedAtSeq: { type: Number, required: true },
    checkedBy: { type: String, required: true },
  },
  { _id: false },
);

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    gameId: { type: String, required: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    userName: { type: String, required: true },
    userRole: { type: String, enum: ["fan", "admin"], default: "fan" },
    factCheck: { type: factCheckSchema, default: null },
    text: { type: String, required: true, trim: true, maxlength: 300 },
  },
  { timestamps: true },
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

export default ChatMessage;
