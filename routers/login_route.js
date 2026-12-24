const express = require('express');
const router = express.Router() ;
const auth =require("../middlewares/auth")

const login_controller = require('../controllers/login_controller');

router
.get("/login" , 
login_controller.login)


router
.post("/sign_in" ,
// auth.user_logout, 
login_controller.sign_in)

router
.get("/logout" , 
// auth.user_login ,
 login_controller.sign_out)






module.exports= router ;