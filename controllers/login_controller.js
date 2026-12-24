const user_data = require('../models/user_data')
const bcrypt = require('bcrypt')
const AysncHandler = require("express-async-handler")


const login = AysncHandler( async (req , res) => {
    res.render("login" , {title:"Login Site" , success:req.session.success })
})

const sign_in =AysncHandler( async (req ,res) => {
    const {email , password}  = req.body ; 
if (!email || !password) {
    req.session.success= "please,enter your data !"
    res.redirect("/login")
} else {
    const user_founded =await user_data.findOne({email})

    if (user_founded) {
        const password_check =await bcrypt.compare(password ,user_founded.password)
        if (password_check) {
            req.session.user=user_founded;
            req.session.title="Home Site"
            res.status(200).redirect("/home")
        } else {
            req.session.success="email or password wrong"
            res.redirect("/login")
        }

    } else {
        req.session.success="user not founded"
        res.redirect("/login")
    }
}



    
})
const sign_out = AysncHandler ( async (req , res ) => {
    try {
        req.session.destroy();
        res.redirect("/login")
    } catch (error) {
      console.log(error);
    }
        })


module.exports = {login ,sign_in ,sign_out}