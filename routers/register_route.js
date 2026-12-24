const express = require('express');
const router = express.Router() ;
const multer = require('multer');

var storage = multer.diskStorage({
    destination:function (req , file , callback) {
        callback(null , './uploads')
    },
    filename:function (req , file , callback) {
        callback(null , file.fieldname+"_"+Date.now+"_"+file.originalname )
    },
})

var upload= multer({
    storage:storage ,
}).single("image")


const register_controller = require('../controllers/register_controller');

router.get("/registration" , register_controller.registration)
router.post("/signup" ,upload, register_controller.signup)






module.exports= router ;