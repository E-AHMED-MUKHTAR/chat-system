const express = require('express');
const router = express.Router() ;

const home_controller = require('../controllers/home_controller');

router.get("/home" , home_controller.home_page)

router.post("/save-chat" , home_controller.saveChat)




module.exports= router ;