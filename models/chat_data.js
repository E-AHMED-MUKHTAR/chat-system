const mongoose = require('mongoose');
const chatSchema = new mongoose.Schema({
    sender_id:{
        type:mongoose.Schema.Types.ObjectId,
        ref:'personal_iformation'
    },
    receiver_id:{
        type:mongoose.Schema.Types.ObjectId,
        ref:'personal_iformation'
    },
    message:{
        type:String ,
        require:true
    }
},{timestamps:true})

module.exports=mongoose.model("chat_data" ,chatSchema )