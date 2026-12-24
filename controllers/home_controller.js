const chat_data = require("../models/chat_data")
const user_data = require('../models/user_data')
const AysncHandler = require("express-async-handler")



const home_page =AysncHandler(  async (req , res ) => {
    try {
        const users =await user_data.find({_id :{$nin:[req.session.user._id]}});
        return res.render("home" , {
            user:req.session.user , 
            title:req.session.title ,
            users:users
        })
    } catch (error) {
        
       return console.log(error);
    }
    

  
})

const saveChat =AysncHandler( async (req , res ) => {

const Message =   req.body.message; 

// const encrption = Buffer.from(Message, 'utf8').toString('base64')  

    // const encryptionMessage =encrption;
    
    try {   
        var chat =new chat_data({
            sender_id :req.body.sender_id,
            receiver_id :req.body.receiver_id,
            message :Message,
        })
        var newchat =await chat.save();
        res.status(200).send({success:true , msg:"chat inserted ."  , data:newchat})

    } catch (error) {
        
       res.status(400).send({success:false , msg:error.message})
    }
})

module.exports = {home_page , saveChat}