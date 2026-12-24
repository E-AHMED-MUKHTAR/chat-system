

const user_data = require('../models/user_data')
const AysncHandler = require("express-async-handler")

const bcrypt = require('bcrypt');




const  registration =AysncHandler( async (req , res) => {
    res.render("registration"  ,{ title:"Registration" , success: req.session.success})

})

const  signup =  AysncHandler( async (req , res ) => {
    const {name , email , password , phone } = req.body ; 
    const hashing_password = await bcrypt.hash(password , 10); 
    const adding_user = await user_data.create({
        name:name, 
        email :email , 
        password: hashing_password, 
        phone:phone ,
        image :req.file.filename  

    })
    if (adding_user) {
        req.session.success="user added successfully please login"
        res.redirect("/login")
    }else{
        req.session.success="somthing wrong"
        res.redirect("/registration")
    }

})




module.exports ={
    registration ,
    signup
}