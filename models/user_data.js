const mongoose = require('mongoose');
const user_schema = new mongoose.Schema({
    name:{
        type:String,
        require:true 
    },
    email:{
        type:String,
        require:true 
    },
    password:{
        type:String,
        require:true 
    },
    phone:{
        type:String,
        require:true 
    },
    image:{
        type:String,
        require:true 
    },
    is_online:{
        type:Boolean,
        default:'0'
    },
    created:{
        type:Date,
        require:true,
        default:Date.now

    }

},    {timestamps:true})
module.exports=mongoose.model("personal_iformation" ,user_schema )


