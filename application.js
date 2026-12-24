const express = require('express');
const application = express();
const http = require('http');
const server = http.createServer(application);
const {Server} =require("socket.io")
const io =new Server(server);

require("dotenv").config();

const user_models = require("./models/user_data")
const  chat_data= require("./models/chat_data")

const port = process.env.PORT || 2000 ; 

const session = require('express-session');

application.set('view engine' , "ejs");
application.use(express.static("public"));
application.use(express.static("uploads"));


const mongoose = require('mongoose');
mongoose.connect(process.env.DATABASE_CONNECTION , {useNewUrlParser:true , useUnifiedTopology:true})
    .then((result) => {
        server.listen (port, () => {
            console.log(`application listen port http://localhost:1000/login`);
            
        })
    }).catch((err) => {
        console.log(err);
    });

application.use(express.urlencoded({extended:false}));
application.use(express.json());

const {SESSION_SECRET} = process.env ;
application.use(
    session({
        secret:SESSION_SECRET,
        saveUninitialized:true,
        resave:false
    })
   
)




const login_route =require("./routers/login_route")
application.use(login_route)

const register_route =require("./routers/register_route")
application.use(register_route)

const home_route =require("./routers/home_route")
application.use(home_route)






// chat code  =======================================================================

var usp =io.of('/user-namespace');

usp.on('connection',async (socket) => {
    
    var userId = socket.handshake.auth.token
    await user_models.findByIdAndUpdate({_id:userId} , {$set:{is_online:'1'}})
// 

socket.broadcast.emit("getOnlineUser" , {user_id:userId})

// 
    console.log('a user connected');



    socket.on('disconnect' ,async () => {
        
        var userId = socket.handshake.auth.token
        await user_models.findByIdAndUpdate({_id:userId} , {$set:{is_online:'0'}})

        
socket.broadcast.emit("getOfflineUser" , {user_id:userId})
        console.log('a user disconnected');
        
    })



    socket.on('newChat' , function(data) {
        socket.broadcast.emit('loadNewChat' , data);
      })
     

      socket.on('existsChat'  ,async (data) => {
        var chats = await chat_data.find({
            $or:[
                {sender_id :data.sender_id , receiver_id:data.receiver_id},
                {sender_id :data.receiver_id , receiver_id:data.sender_id}
            ]
        })
        socket.emit('loadChats' , {chats :chats })
      } )





  });




 
//  chat end =======================================================================







//   error message 404
application.use( (req,res) => { 
    res.status(404).send("not founded")
})
